# Unauthenticated liveness for the private-service contract (ADR 0002).
# Reports only the service name and version, never data or configuration.
class HealthController < ApplicationController
  skip_before_action :authenticate!

  def show
    render json: { status: "ok", service: "cables-api", version: Cables::VERSION }
  end
end
