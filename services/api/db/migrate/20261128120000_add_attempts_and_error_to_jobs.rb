class AddAttemptsAndErrorToJobs < ActiveRecord::Migration[8.1]
  def change
    add_column :jobs, :attempts, :integer, null: false, default: 0
    add_column :jobs, :error, :string
  end
end
