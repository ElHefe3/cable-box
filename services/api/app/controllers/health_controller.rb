# Unauthenticated liveness for the private-service contract (ADR 0002).
# Reports only the service name and version, never data or configuration.
class HealthController < ActionController::API
  def show
    render json: { status: "ok", service: "cables-api", version: Cables::VERSION }
  end
end
