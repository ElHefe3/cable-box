# Shared checks for raw image bodies sent with Idempotency-Key and X-Content-SHA256 headers.
module ImageUpload
  extend ActiveSupport::Concern

  # Returns [body, type, declared_sha] or renders an error and returns nil.
  def read_image_body
    declared = request.headers["X-Content-SHA256"].to_s.downcase
    body = request.body.read
    if body.bytesize > CapabilitiesController::MAX_UPLOAD_BYTES
      render_error :payload_too_large, "too_large", "Photo is larger than #{CapabilitiesController::MAX_UPLOAD_BYTES} bytes"
      return nil
    end
    unless Digest::SHA256.hexdigest(body) == declared
      render_error :unprocessable_entity, "hash_mismatch", "Body does not match X-Content-SHA256"
      return nil
    end
    type = request.content_type.to_s
    unless type.start_with?("image/") && image?(body)
      render_error :unsupported_media_type, "unsupported_media_type", "Only images are accepted"
      return nil
    end
    [ body, type, declared ]
  end

  private

  def image?(bytes)
    bytes.start_with?("\xFF\xD8\xFF".b, "\x89PNG".b, "GIF8".b) || bytes.byteslice(8, 4) == "WEBP" || bytes.byteslice(4, 4) == "ftyp"
  end
end
