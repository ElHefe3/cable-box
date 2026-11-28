class CreateDevicesAndPairingCodes < ActiveRecord::Migration[8.1]
  def change
    create_table :devices, id: :uuid do |t|
      t.string :name, null: false
      t.string :token_digest, null: false
      t.datetime :last_seen_at
      t.datetime :revoked_at
      t.timestamps
    end
    add_index :devices, :token_digest, unique: true

    create_table :pairing_codes, id: :uuid do |t|
      t.string :code_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :used_at
      t.timestamps
    end
    add_index :pairing_codes, :code_digest, unique: true
  end
end
