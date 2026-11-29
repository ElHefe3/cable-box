# Extra photos for an item, for example the other end of a cable. Idempotent on Idempotency-Key.
class ItemPhotosController < ApplicationController
  include ImageUpload

  before_action :require_device!, only: :create

  def create
    item = Item.find(params[:id])
    key = request.headers["Idempotency-Key"].presence
    return render_error(:bad_request, "missing_idempotency_key", "Idempotency-Key header is required") unless key

    existing = ItemPhoto.find_by(idempotency_key: key)
    return render(json: existing.as_api, status: :ok) if existing

    body, type, sha = read_image_body
    return unless body

    photo = ItemPhoto.transaction do
      ItemPhoto.create!(item: item, idempotency_key: key, sha256: sha).tap do |p|
        p.image.attach(io: StringIO.new(body), filename: "#{p.id}.#{type.split('/').last}", content_type: type)
        # A new photo gives an unsure or failed identification a better chance.
        item.job.retry! if item.job && %w[needs_human failed].include?(item.job.status)
      end
    end
    IdentifyWebhook.request_if_automatic!
    render json: photo.as_api, status: :created
  rescue ActiveRecord::RecordNotUnique
    render json: ItemPhoto.find_by!(idempotency_key: key).as_api, status: :ok
  end

  def show
    blob = Item.find(params[:id]).extra_photos.find(params[:photo_id]).image
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end
end
