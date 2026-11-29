require "net/http"
require "openssl"

# A nudge to whatever runs the identification agent: "there is work in the queue". It carries no
# photos and no personal data, only counts and ids. The agent still claims jobs over MCP and
# submits results there, so the queue stays the only path for results (ADR 0007).
#
# Configured by two environment variables, which stay on the server:
#   IDENTIFY_WEBHOOK_URL     http(s) address that receives the POST
#   IDENTIFY_WEBHOOK_SECRET  shared secret used to sign each request
module IdentifyWebhook
  MIN_GAP = 10.seconds          # one webhook per gap; the receiver claims every queued job anyway
  TIMEOUT = 5                   # seconds, connect and read
  THROTTLE_KEY = "webhook_last_sent_at"

  module_function

  def url = ENV["IDENTIFY_WEBHOOK_URL"].to_s.strip
  def secret = ENV["IDENTIFY_WEBHOOK_SECRET"].to_s

  def configured?
    uri = URI.parse(url)
    uri.is_a?(URI::HTTP) && uri.host.present? && secret.present?
  rescue URI::InvalidURIError
    false
  end

  # Ask for a webhook. Returns :not_configured, :throttled or :requested.
  def request!
    return :not_configured unless configured?
    return :throttled unless claim_slot

    IdentifyWebhookJob.perform_later
    :requested
  end

  # Called after a job is queued. Does nothing unless the owner turned automatic identification on.
  def request_if_automatic!
    request! if Setting.auto_identify? && configured?
  end

  def payload
    { event: "identification.requested", queued: Job.where(status: "queued").count,
      job_ids: Job.where(status: "queued").order(:created_at).limit(50).pluck(:id), sent_at: Time.current.iso8601 }
  end

  def signature(timestamp, body) = "sha256=#{OpenSSL::HMAC.hexdigest("SHA256", secret, "#{timestamp}.#{body}")}"

  # Raises on a network error or a non-2xx answer, so the job retries.
  def deliver(body: payload.to_json)
    uri = URI.parse(url)
    timestamp = Time.current.to_i.to_s
    request = Net::HTTP::Post.new(uri, "Content-Type" => "application/json", "User-Agent" => "cables-api",
                                       "X-Cables-Timestamp" => timestamp, "X-Cables-Signature" => signature(timestamp, body))
    request.body = body
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https",
                                open_timeout: TIMEOUT, read_timeout: TIMEOUT) { |http| http.request(request) }
    raise "Webhook answered #{response.code}" unless response.is_a?(Net::HTTPSuccess)

    response.code.to_i
  end

  # Take the next send slot unless one was taken less than MIN_GAP ago. Atomic across processes.
  def claim_slot
    Setting.transaction do
      row = Setting.lock.find_or_create_by!(key: THROTTLE_KEY)
      last = Time.zone.parse(row.value.to_s) if row.value
      return false if last && last > MIN_GAP.ago

      row.update!(value: Time.current.iso8601(3))
      true
    end
  end
end
