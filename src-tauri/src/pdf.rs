use crate::error::{AppError, AppResult};
use base64::{engine::general_purpose::STANDARD, Engine};
use lopdf::{
    content::{Content, Operation},
    dictionary, Document, Object, Stream,
};
use serde::{Deserialize, Serialize};
use std::path::Path;

const SOURCE_KEY: &[u8] = b"LumenSource";
const NOTES_KEY: &[u8] = b"LumenAnnotations";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedPdf {
    pub name: String,
    pub path: String,
    pub base64: String,
    pub annotations: String,
    pub page_count: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageOverlay {
    pub page: u32,
    pub png_base64: String,
    pub rotation: u16,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRequest {
    pub source_base64: String,
    pub output_path: String,
    pub annotations: String,
    pub overlays: Vec<PageOverlay>,
}

fn embedded_stream(document: &Document, key: &[u8]) -> Option<Vec<u8>> {
    let reference = document
        .catalog()
        .ok()?
        .get(key)
        .ok()?
        .as_reference()
        .ok()?;
    let stream = document.get_object(reference).ok()?.as_stream().ok()?;
    stream
        .decompressed_content()
        .ok()
        .or_else(|| Some(stream.content.clone()))
}

pub fn open(path: &str) -> AppResult<OpenedPdf> {
    let bytes = std::fs::read(path)?;
    let document = Document::load_mem(&bytes)?;
    let source = embedded_stream(&document, SOURCE_KEY).unwrap_or(bytes);
    let annotations = embedded_stream(&document, NOTES_KEY)
        .and_then(|value| String::from_utf8(value).ok())
        .unwrap_or_else(|| "[]".to_string());
    let name = Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("document.pdf")
        .to_string();
    let page_count = document.get_pages().len();
    Ok(OpenedPdf {
        name,
        path: path.to_string(),
        base64: STANDARD.encode(source),
        annotations,
        page_count,
    })
}

pub fn save(request: SaveRequest) -> AppResult<()> {
    let source = STANDARD
        .decode(&request.source_base64)
        .map_err(|error| AppError::Invalid(format!("PDF data: {error}")))?;
    let mut document = Document::load_mem(&source)?;
    let pages = document.get_pages();
    let _: serde_json::Value = serde_json::from_str(&request.annotations)
        .map_err(|error| AppError::Invalid(format!("Annotation data: {error}")))?;

    for overlay in request.overlays {
        let page_id = *pages
            .get(&overlay.page)
            .ok_or_else(|| AppError::Invalid(format!("Page {} does not exist", overlay.page)))?;
        let png = STANDARD
            .decode(
                overlay
                    .png_base64
                    .trim_start_matches("data:image/png;base64,"),
            )
            .map_err(|error| AppError::Invalid(format!("Overlay image: {error}")))?;
        let image = image::load_from_memory_with_format(&png, image::ImageFormat::Png)?;
        let rgba = image.to_rgba8();
        let rgba = match overlay.rotation % 360 {
            90 => image::imageops::rotate270(&rgba),
            180 => image::imageops::rotate180(&rgba),
            270 => image::imageops::rotate90(&rgba),
            _ => rgba,
        };
        let (pixel_width, pixel_height) = rgba.dimensions();
        if pixel_width == 0 || pixel_height == 0 || pixel_width > 12000 || pixel_height > 12000 {
            return Err(AppError::Invalid("Overlay dimensions are invalid".into()));
        }
        let mut rgb = Vec::with_capacity((pixel_width * pixel_height * 3) as usize);
        let mut alpha = Vec::with_capacity((pixel_width * pixel_height) as usize);
        for pixel in rgba.pixels() {
            rgb.extend_from_slice(&pixel.0[..3]);
            alpha.push(pixel.0[3]);
        }
        let mask_id = document.add_object(Stream::new(dictionary! {
            "Type" => "XObject", "Subtype" => "Image", "Width" => pixel_width as i64,
            "Height" => pixel_height as i64, "ColorSpace" => "DeviceGray", "BitsPerComponent" => 8
        }, alpha));
        let image_id = document.add_object(Stream::new(dictionary! {
            "Type" => "XObject", "Subtype" => "Image", "Width" => pixel_width as i64,
            "Height" => pixel_height as i64, "ColorSpace" => "DeviceRGB", "BitsPerComponent" => 8,
            "SMask" => mask_id
        }, rgb));
        let image_name = format!("LumenOverlay{}", overlay.page);
        document.add_xobject(page_id, image_name.as_bytes(), image_id)?;
        let content = Content {
            operations: vec![
                Operation::new("q", vec![]),
                Operation::new(
                    "cm",
                    vec![
                        overlay.width.into(),
                        0.into(),
                        0.into(),
                        overlay.height.into(),
                        overlay.x.into(),
                        overlay.y.into(),
                    ],
                ),
                Operation::new("Do", vec![Object::Name(image_name.into_bytes())]),
                Operation::new("Q", vec![]),
            ],
        };
        document.add_page_contents(page_id, content.encode()?)?;
    }

    // Keep the untouched source for editable, non-accumulating resaves.
    let source_id = document.add_object(Stream::new(
        dictionary! { "Type" => "EmbeddedFile" },
        source,
    ));
    let notes_id = document.add_object(Stream::new(
        dictionary! { "Type" => "EmbeddedFile" },
        request.annotations.into_bytes(),
    ));
    document.catalog_mut()?.set(SOURCE_KEY, source_id);
    document.catalog_mut()?.set(NOTES_KEY, notes_id);
    document.compress();

    let path = Path::new(&request.output_path);
    let parent = path
        .parent()
        .ok_or_else(|| AppError::Invalid("Invalid output path".into()))?;
    let temp = tempfile::NamedTempFile::new_in(parent)?;
    document.save(temp.path())?;
    temp.persist(path)
        .map_err(|error| AppError::Io(error.error))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageBuffer, Rgba};
    use std::io::Cursor;

    fn sample_pdf(path: &Path) {
        let mut document = Document::with_version("1.5");
        let pages_id = document.new_object_id();
        let content_id = document.add_object(Stream::new(dictionary! {}, Vec::new()));
        let page_id = document.add_object(dictionary! {
            "Type" => "Page", "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 200.into(), 300.into()],
            "Contents" => content_id,
        });
        document.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => vec![page_id.into()], "Count" => 1,
            }),
        );
        let catalog_id =
            document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        document.trailer.set("Root", catalog_id);
        document.save(path).unwrap();
    }

    #[test]
    fn save_and_reopen_retains_editable_annotations_without_stacking() {
        let directory = tempfile::tempdir().unwrap();
        let original = directory.path().join("original.pdf");
        let saved = directory.path().join("saved.pdf");
        sample_pdf(&original);
        let first = open(original.to_str().unwrap()).unwrap();
        let png = {
            let image = ImageBuffer::from_pixel(2, 2, Rgba([255, 200, 0, 128]));
            let mut bytes = Cursor::new(Vec::new());
            DynamicImage::ImageRgba8(image)
                .write_to(&mut bytes, image::ImageFormat::Png)
                .unwrap();
            STANDARD.encode(bytes.into_inner())
        };
        save(SaveRequest {
            source_base64: first.base64.clone(),
            output_path: saved.to_string_lossy().into_owned(),
            annotations: r#"[{"id":"note-1","kind":"card"}]"#.into(),
            overlays: vec![PageOverlay {
                page: 1,
                png_base64: png,
                rotation: 0,
                x: 0.0,
                y: 0.0,
                width: 200.0,
                height: 300.0,
            }],
        })
        .unwrap();
        let reopened = open(saved.to_str().unwrap()).unwrap();
        assert_eq!(reopened.base64, first.base64);
        assert!(reopened.annotations.contains("note-1"));
        let saved_document = Document::load(&saved).unwrap();
        let page_id = *saved_document.get_pages().get(&1).unwrap();
        assert!(saved_document
            .get_page_content(page_id)
            .windows(13)
            .any(|part| part == b"LumenOverlay1"));
        save(SaveRequest {
            source_base64: reopened.base64,
            output_path: saved.to_string_lossy().into_owned(),
            annotations: "[]".into(),
            overlays: Vec::new(),
        })
        .unwrap();
        let clean_document = Document::load(&saved).unwrap();
        let page_id = *clean_document.get_pages().get(&1).unwrap();
        assert!(!clean_document
            .get_page_content(page_id)
            .windows(13)
            .any(|part| part == b"LumenOverlay1"));
    }
}
