use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateRequest {
    pub text: String,
    pub source: String,
    pub target: String,
    pub provider: String,
    pub endpoint: Option<String>,
    pub api_key: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Translation {
    pub text: String,
    pub detected_language: Option<String>,
}

fn check_endpoint(raw: &str) -> AppResult<String> {
    let mut url = url::Url::parse(raw)
        .map_err(|_| AppError::Invalid("Enter a valid LibreTranslate URL".into()))?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if url.scheme() != "https" && !(local && url.scheme() == "http") {
        return Err(AppError::Invalid(
            "Use HTTPS, or HTTP for a local server".into(),
        ));
    }
    let path = url.path().trim_end_matches('/');
    if !path.ends_with("/translate") {
        url.set_path(&format!("{path}/translate"));
    }
    Ok(url.to_string())
}

pub async fn translate(request: TranslateRequest) -> AppResult<Translation> {
    let text = request.text.trim();
    if text.is_empty() {
        return Err(AppError::Invalid("Select text to translate".into()));
    }
    if text.chars().count() > 5000 {
        return Err(AppError::Invalid("Select at most 5,000 characters".into()));
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(18))
        .build()
        .map_err(|error| AppError::Translation(error.to_string()))?;
    let key = request.api_key.unwrap_or_default();
    let (response, detected) = match request.provider.as_str() {
        "libre" => {
            let endpoint = check_endpoint(request.endpoint.as_deref().unwrap_or(""))?;
            let payload = serde_json::json!({"q": text, "source": request.source, "target": request.target, "format": "text", "api_key": key});
            (client.post(endpoint).json(&payload).send().await, None)
        }
        "deepl" => {
            if key.is_empty() {
                return Err(AppError::Invalid("Add a DeepL API key in Settings".into()));
            }
            let mut params = vec![
                ("text", text.to_string()),
                ("target_lang", request.target.to_uppercase()),
            ];
            if request.source != "auto" {
                params.push(("source_lang", request.source.to_uppercase()));
            }
            (
                client
                    .post("https://api-free.deepl.com/v2/translate")
                    .header("Authorization", format!("DeepL-Auth-Key {key}"))
                    .form(&params)
                    .send()
                    .await,
                None,
            )
        }
        "mymemory" => {
            let source = if request.source == "auto" {
                if text.chars().any(|c| ('\u{0600}'..='\u{06ff}').contains(&c)) {
                    "ar"
                } else {
                    "en"
                }
            } else {
                &request.source
            };
            let pair = format!("{source}|{}", request.target);
            (
                client
                    .get("https://api.mymemory.translated.net/get")
                    .query(&[("q", text), ("langpair", pair.as_str())])
                    .send()
                    .await,
                Some(source.to_string()),
            )
        }
        _ => return Err(AppError::Invalid("Unknown translation provider".into())),
    };
    let response = response
        .map_err(|error| AppError::Translation(format!("Network request failed: {error}")))?;
    let status = response.status();
    if status.as_u16() == 429 {
        return Err(AppError::Translation(
            "Rate limit reached. Try again later or choose another provider".into(),
        ));
    }
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(AppError::Translation(
            "API key was rejected. Check Settings".into(),
        ));
    }
    if !status.is_success() {
        return Err(AppError::Translation(format!(
            "Provider returned HTTP {status}"
        )));
    }
    let json: Value = response
        .json()
        .await
        .map_err(|error| AppError::Translation(format!("Invalid provider response: {error}")))?;
    let translated = match request.provider.as_str() {
        "mymemory" => json
            .pointer("/responseData/translatedText")
            .and_then(Value::as_str),
        "libre" => json.get("translatedText").and_then(Value::as_str),
        "deepl" => json.pointer("/translations/0/text").and_then(Value::as_str),
        _ => None,
    }
    .ok_or_else(|| AppError::Translation("Provider did not return translated text".into()))?;
    let detected_language = if request.provider == "deepl" {
        json.pointer("/translations/0/detected_source_language")
            .and_then(Value::as_str)
            .map(str::to_lowercase)
    } else {
        detected
    };
    Ok(Translation {
        text: translated.to_string(),
        detected_language,
    })
}

#[cfg(test)]
mod tests {
    use super::{check_endpoint, translate, TranslateRequest};
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[test]
    fn libre_endpoint_keeps_custom_path() {
        assert_eq!(
            check_endpoint("https://example.com/api/").unwrap(),
            "https://example.com/api/translate"
        );
        assert_eq!(
            check_endpoint("http://localhost:5000/translate").unwrap(),
            "http://localhost:5000/translate"
        );
        assert!(check_endpoint("http://example.com/api/").is_err());
    }

    #[test]
    fn libre_translation_uses_the_configured_endpoint() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 4096];
            let read = stream.read(&mut request).unwrap();
            assert!(String::from_utf8_lossy(&request[..read]).starts_with("POST /api/translate "));
            let body = br#"{"translatedText":"bonjour"}"#;
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            stream.write_all(header.as_bytes()).unwrap();
            stream.write_all(body).unwrap();
        });
        let translated = tauri::async_runtime::block_on(translate(TranslateRequest {
            text: "hello".into(),
            source: "en".into(),
            target: "fr".into(),
            provider: "libre".into(),
            endpoint: Some(format!("http://{address}/api/")),
            api_key: None,
        }))
        .unwrap();
        server.join().unwrap();
        assert_eq!(translated.text, "bonjour");
    }
}
