class CreateSettings < ActiveRecord::Migration[8.1]
  def change
    create_table :settings, id: false do |t|
      t.string :key, null: false, primary_key: true
      t.jsonb :value
      t.timestamps
    end
  end
end
