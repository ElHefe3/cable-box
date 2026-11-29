# Items are any household item, not only cables. `kind` is the owner's correction of what it is;
# `details` holds the owner's edits and additions to the fields the agent proposed.
class AddKindAndDetailsToItems < ActiveRecord::Migration[8.1]
  def change
    add_column :items, :kind, :string
    add_column :items, :details, :jsonb, null: false, default: []
  end
end
