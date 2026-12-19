module Households
  # For the settle-up map and the "paid vs. fair share" bars: per person, what
  # they paid (multi-payer expenses split by what each put in), what their share
  # of everything came to, where they stand now (payments included, the same
  # number as the balance), and the things they paid for, biggest first.
  # Integer cents throughout; read-only.
  module WhoPaid
    ITEMS = 8

    module_function

    def call(household)
      expenses = household.expenses.active.includes(:shares).order(spent_on: :desc, created_at: :desc).to_a
      paid = Hash.new(0)
      items = Hash.new { |h, k| h[k] = [] }
      share = Hash.new(0)
      expenses.each do |e|
        e.payers_hash.each do |mid, cents|
          paid[mid] += cents
          items[mid] << { expense_id: e.id, description: e.description, cents:, spent_on: e.spent_on }
        end
        e.shares.each { |s| share[s.member_id] += s.share_cents }
      end
      nets = Hometab::Ledger::Balances.net_positions(household.debts)

      household.members.order(:created_at).filter_map do |m|
        next if m.former? && paid[m.id].zero? && share[m.id].zero?

        mine = items[m.id].sort_by { -_1[:cents] }
        { member_id: m.id, paid_cents: paid[m.id], share_cents: share[m.id], net_cents: nets[m.id] || 0,
          items: mine.first(ITEMS), more_items: [mine.size - ITEMS, 0].max }
      end
    end
  end
end
