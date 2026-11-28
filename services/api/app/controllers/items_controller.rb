class ItemsController < ApplicationController
  def index
    render json: { items: Item.includes(:job).order(created_at: :desc).limit(200).map(&:as_api) }
  end

  def show = render(json: Item.find(params[:id]).as_api)
end
