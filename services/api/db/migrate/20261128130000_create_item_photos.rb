class CreateItemPhotos < ActiveRecord::Migration[8.1]
  def change
    # An item can be created by hand, without a photo.
    change_column_null :items, :idempotency_key, true
    change_column_null :items, :photo_sha256, true

    create_table :item_photos, id: :uuid do |t|
      t.references :item, type: :uuid, null: false, foreign_key: true
      t.string :idempotency_key, null: false
      t.string :sha256, null: false
      t.timestamps
    end
    add_index :item_photos, :idempotency_key, unique: true
  end
end
