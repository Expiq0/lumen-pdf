use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("File error: {0}")]
    Io(#[from] std::io::Error),
    #[error("PDF error: {0}")]
    Pdf(#[from] lopdf::Error),
    #[error("Image error: {0}")]
    Image(#[from] image::ImageError),
    #[error("Invalid data: {0}")]
    Invalid(String),
    #[error("Translation service: {0}")]
    Translation(String),
}

pub type AppResult<T> = Result<T, AppError>;

pub fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}
