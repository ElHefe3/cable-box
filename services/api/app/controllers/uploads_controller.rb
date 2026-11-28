# Receives a raw photo from the phone outbox. Idempotent on the Idempotency-Key header.
class UploadsController < ApplicationController
  before_action { render_error :forbidden, "forbidden", "This token cannot do that" if @role == :agent }

  def create
    key = request.headers["Idempotency-Key"].presence
    declared = request.headers["X-Content-SHA256"].to_s.downcase
    return render_error(:bad_request, "missing_idempotency_key", "Idempotency-Key header is required") unless key

    existing = Item.find_by(idempotency_key: key)
    return render(json: reply(existing), status: :ok) if existing

    body = request.body.read
    return render_error(:payload_too_large, "too_large", "Photo is larger than #{CapabilitiesController::MAX_UPLOAD_BYTES} bytes") if body.bytesize > CapabilitiesController::MAX_UPLOAD_BYTES

    return render_error(:unprocessable_entity, "hash_mismatch", "Body does not match X-Content-SHA256") unless Digest::SHA256.hexdigest(body) == declared

    type = request.content_type.to_s
    return render_error(:unsupported_media_type, "unsupported_media_type", "Only images are accepted") unless type.start_with?("image/") && image?(body)

    item = Item.transaction do
      Item.create!(idempotency_key: key, photo_sha256: declared).tap do |i|
        i.photo.attach(io: StringIO.new(body), filename: "#{i.id}.#{type.split('/').last}", content_type: type)
        i.create_job!
      end
    end
    render json: reply(item), status: :created
  rescue ActiveRecord::RecordNotUnique
    render json: reply(Item.find_by!(idempotency_key: key)), status: :ok
  end

  private

  def reply(item) = { id: item.id, sha256: item.photo_sha256, job_id: item.job.id }

  def image?(bytes)
    bytes.start_with?("\xFF\xD8\xFF".b, "\x89PNG".b, "GIF8".b) || bytes.byteslice(8, 4) == "WEBP" || bytes.byteslice(4, 4) == "ftyp"
  end
end
