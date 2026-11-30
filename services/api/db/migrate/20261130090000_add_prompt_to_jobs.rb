class AddPromptToJobs < ActiveRecord::Migration[8.1]
  def change
    add_column :jobs, :prompt, :string
  end
end
