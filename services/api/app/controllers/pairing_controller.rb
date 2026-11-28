# Exchange a one-time code for a revocable device token.
class PairingController < ApplicationController
  skip_before_action :authenticate!
  rate_limit to: 10, within: 1.minute, only: :redeem, with: -> { render_error :too_many_requests, "rate_limited", "Try again shortly" }

  def redeem
    return render_error(:unauthorized, "invalid_code", "Code is invalid or expired") unless PairingCode.redeem(params[:code])

    device, token = Device.pair!(params[:name])
    render json: { device_id: device.id, token: token }, status: :created
  end
end
