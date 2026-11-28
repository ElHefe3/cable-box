class CreateBoxes < ActiveRecord::Migration[8.1]
  def change
    create_table :boxes, id: :uuid do |t|
      t.string :code, null: false
      t.string :label, null: false
      t.text :description
      t.timestamps
    end
    add_index :boxes, :code, unique: true

    add_reference :items, :box, type: :uuid, foreign_key: { on_delete: :nullify }
  end
end
