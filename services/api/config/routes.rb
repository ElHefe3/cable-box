Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check
  get "health" => "health#show"
  get "capabilities" => "capabilities#show"

  patch "settings" => "settings#update"
  post "pairing/redeem" => "pairing#redeem"
  post "uploads" => "uploads#create"
  resources :boxes, only: %i[index show create destroy]
  patch "boxes/:id" => "boxes#update"
  patch "items/:id" => "items#update"
  resources :items, only: %i[index show destroy create] do
    post "photos" => "item_photos#create", on: :member
    get "photos/:photo_id" => "item_photos#show", on: :member
    get :photo, on: :member
    post :retry, on: :member
    post :resubmit, on: :member
    post :identify, on: :member
  end
  post "jobs/claim" => "jobs#claim"
  resources :jobs, only: :show do
    get :photo, on: :member
    post :result, on: :member
    post :release, on: :member
    get "photos/:photo_id" => "job_photos#show", on: :member
    post :fail, on: :member
  end
end
