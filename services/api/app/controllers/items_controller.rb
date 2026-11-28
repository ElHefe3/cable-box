class ItemsController < ApplicationController
  def index
    render json: { items: Item.includes(:job).order(created_at: :desc).limit(200).map(&:as_api) }
  end

  def show = render(json: Item.find(params[:id]).as_api)

  def photo
    blob = Item.find(params[:id]).photo
    send_data blob.download, type: blob.content_type, disposition: "inline"
  end
end
