class ItemsController < ApplicationController
  before_action :require_device!, only: %i[create update destroy retry]

  def index
    render json: { items: Item.includes(:job).order(created_at: :desc).limit(200).map(&:as_api) }
  end

  def show = render(json: Item.find(params[:id]).as_api)

  # An item made by hand, without a photo. It has no identification job.
  def create
    item = Item.new(params.permit(:name, :notes, :cable_type).to_h)
    if item.save
      render json: item.as_api, status: :created
    else
      render_error :unprocessable_entity, "invalid", item.errors.full_messages.to_sentence
    end
  end

  # Disposition and details are the owner's; they never touch the identification result.
  def update
    item = Item.find(params[:id])
    attrs = params.permit(:name, :notes, :cable_type, :disposition, :box_id).to_h
    if attrs["box_id"].present? && !Box.exists?(attrs["box_id"])
      return render_error(:unprocessable_entity, "invalid", "Box does not exist")
    end

    if item.update(attrs)
      render json: item.as_api
    else
      render_error :unprocessable_entity, "invalid", item.errors.full_messages.to_sentence
    end
  end

  def destroy
    Item.find(params[:id]).destroy!
    head :no_content
  end

  def retry
    item = Item.find(params[:id])
    return render_error(:conflict, "not_failed", "Only a failed identification can be retried") unless item.job&.status == "failed"

    item.job.retry!
    render json: item.reload.as_api
  end

  def photo
    blob = Item.find(params[:id]).photo
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end
end
