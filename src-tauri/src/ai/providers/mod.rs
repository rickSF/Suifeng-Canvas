use std::sync::Arc;

use super::AIProvider;

pub mod huiqu;
pub mod runninghub;

pub use huiqu::HuiquProvider;
pub use runninghub::RunningHubProvider;

pub fn build_default_providers() -> Vec<Arc<dyn AIProvider>> {
    vec![
        Arc::new(HuiquProvider::new()),
        Arc::new(RunningHubProvider::new()),
    ]
}
