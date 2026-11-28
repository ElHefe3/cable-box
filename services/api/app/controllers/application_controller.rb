# Private-service contract: bearer auth and one error envelope {"error": {"code", "message"}}.
class ApplicationController < ActionController::API
  before_action :authenticate!

  rescue_from ActiveRecord::RecordNotFound do
    render_error :not_found, "not_found", "Not found"
  end

  private

  # Phones use a token from pairing (revocable); the agent uses MCP_API_TOKEN.
  def authenticate!
    token = request.authorization.to_s[/\ABearer (.+)\z/, 1]
    @role = if token && Device.authenticate(token)
      :device
    elsif token && secure_equal(token, ENV["MCP_API_TOKEN"])
      :agent
    end
    render_error :unauthorized, "unauthorized", "Missing or invalid token" unless @role
  end

  def require_agent!
    render_error :forbidden, "forbidden", "This token cannot do that" unless @role == :agent
  end

  def require_device!
    render_error :forbidden, "forbidden", "This token cannot do that" unless @role == :device
  end

  def secure_equal(given, expected)
    expected.present? && ActiveSupport::SecurityUtils.secure_compare(Digest::SHA256.hexdigest(given), Digest::SHA256.hexdigest(expected))
  end

  def render_error(status, code, message)
    render json: { error: { code: code, message: message } }, status: status
  end
end
