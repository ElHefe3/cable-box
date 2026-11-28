class CreateItemsAndJobs < ActiveRecord::Migration[8.1]
  def change
    create_table :items, id: :uuid do |t|
      t.string :idempotency_key, null: false
      t.string :photo_sha256, null: false
      t.string :name
      t.text :notes
      t.string :cable_type
      t.string :status, null: false, default: "draft"
      t.string :disposition, null: false, default: "undecided"
      t.timestamps
    end
    add_index :items, :idempotency_key, unique: true

    create_table :jobs, id: :uuid do |t|
      t.references :item, type: :uuid, null: false, foreign_key: true, index: { unique: true }
      t.string :status, null: false, default: "queued"
      t.datetime :claimed_at
      t.jsonb :result
      t.timestamps
    end
    add_index :jobs, [ :status, :created_at ]
  end
end
