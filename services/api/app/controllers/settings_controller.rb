# Switches the owner changes from the phone. Today: whether new photos trigger the webhook by themselves.
class SettingsController < ApplicationController
  before_action :require_device!

  def update
    value = params[:auto_identify]
    return render_error(:unprocessable_entity, "invalid", "auto_identify must be true or false") unless [ true, false ].include?(value)
    return render_error(:conflict, "webhook_not_configured", "This server has no identification webhook") if value && !IdentifyWebhook.configured?

    Setting.put("auto_identify", value)
    render json: { auto_identify: Setting.auto_identify?, webhook_configured: IdentifyWebhook.configured? }
  end
end
