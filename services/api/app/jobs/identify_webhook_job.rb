# Sends the webhook. A failure never touches the identification queue: jobs stay queued and the
# owner can tap Identify now again.
class IdentifyWebhookJob < ApplicationJob
  queue_as :default
  retry_on StandardError, wait: 30.seconds, attempts: 3

  def perform
    return unless IdentifyWebhook.configured?
    return if Job.where(status: "queued").none?   # someone already claimed everything

    IdentifyWebhook.deliver
  end
end
