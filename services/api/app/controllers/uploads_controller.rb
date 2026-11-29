# Receives a raw photo from the phone outbox. Idempotent on the Idempotency-Key header.
class UploadsController < ApplicationController
  include ImageUpload

  before_action { render_error :forbidden, "forbidden", "This token cannot do that" if @role == :agent }

  def create
    key = request.headers["Idempotency-Key"].presence
    return render_error(:bad_request, "missing_idempotency_key", "Idempotency-Key header is required") unless key

    existing = Item.find_by(idempotency_key: key)
    return render(json: reply(existing), status: :ok) if existing

    body, type, sha = read_image_body
    return unless body

    item = Item.transaction do
      Item.create!(idempotency_key: key, photo_sha256: sha).tap do |i|
        i.photo.attach(io: StringIO.new(body), filename: "#{i.id}.#{type.split('/').last}", content_type: type)
        i.create_job!
      end
    end
    IdentifyWebhook.request_if_automatic!
    render json: reply(item), status: :created
  rescue ActiveRecord::RecordNotUnique
    render json: reply(Item.find_by!(idempotency_key: key)), status: :ok
  end

  private

  def reply(item) = { id: item.id, sha256: item.photo_sha256, job_id: item.job.id }
end
