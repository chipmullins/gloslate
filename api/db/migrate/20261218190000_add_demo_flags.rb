# "Try the demo": each visitor gets a throwaway user and a seeded household.
# Both are marked so demo data never mixes with real data and stays out of
# Control's lists and every count.
class AddDemoFlags < ActiveRecord::Migration[8.0]
  def change
    add_column :users, :demo, :boolean, null: false, default: false
    add_column :households, :demo, :boolean, null: false, default: false
  end
end
