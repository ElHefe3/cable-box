# What this server can do, for the private-service contract (ADR 0002). Needs a token, so it
# never reveals configuration to anyone who is not paired.
class CapabilitiesController < ApplicationController
  API_VERSION = 1
  FEATURES = %w[boxes items jobs pairing uploads].freeze
  MAX_UPLOAD_BYTES = 25 * 1024 * 1024

  def show
    render json: { service: "cables-api", version: Cables::VERSION, api_version: API_VERSION,
                   features: FEATURES, max_upload_bytes: MAX_UPLOAD_BYTES,
                   identify_webhook: { configured: IdentifyWebhook.configured?, auto: Setting.auto_identify? } }
  end
end
