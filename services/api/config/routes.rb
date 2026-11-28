Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check
  get "health" => "health#show"
  get "capabilities" => "capabilities#show"

  post "pairing/redeem" => "pairing#redeem"
  post "uploads" => "uploads#create"
  resources :boxes, only: %i[index show create]
  patch "boxes/:id" => "boxes#update"
  patch "items/:id" => "items#update"
  resources :items, only: %i[index show destroy] do
    get :photo, on: :member
    post :retry, on: :member
  end
  post "jobs/claim" => "jobs#claim"
  resources :jobs, only: :show do
    get :photo, on: :member
    post :result, on: :member
    post :release, on: :member
    post :fail, on: :member
  end
end
