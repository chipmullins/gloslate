module Households
  # Spending over time for a tab: each month's everyday spending by category
  # (bills shown on their own so rent doesn't flatten the chart), your share,
  # and one plain headline about what changed. Read-only sums over active
  # expenses; integer cents throughout.
  module Insights
    BILLS = %w[rent utilities internet].freeze
    EVERYDAY = (Expense::CATEGORIES - BILLS).freeze
    LABELS = { "food" => "Food & takeout", "groceries" => "Groceries", "household" => "Household", "other" => "Other" }.freeze

    module_function

    def call(household:, me:, months: 6, today: Date.current)
      first = (today << (months - 1)).beginning_of_month
      rows = household.expenses.active.where(spent_on: first..today).pluck(:id, :category, :amount_cents, :spent_on)
      mine = ExpenseShare.where(expense_id: rows.map(&:first), member_id: me.id).pluck(:expense_id, :share_cents).to_h

      series = (0...months).map do |i|
        start = first >> i
        in_month = rows.select { |_, _, _, d| d >= start && d <= start.end_of_month }
        everyday = in_month.reject { |_, c, _, _| BILLS.include?(c) }
        {
          month: start.strftime("%Y-%m"), label: start.strftime("%b"),
          by_category: EVERYDAY.to_h { |c| [c, everyday.select { _2 == c }.sum { _3 }] },
          everyday_cents: everyday.sum { _3 },
          bills_cents: in_month.select { |_, c, _, _| BILLS.include?(c) }.sum { _3 },
          mine_cents: in_month.sum { |id, *| mine[id].to_i }
        }
      end

      # Start where the history starts (a new tab shouldn't show months of nothing), keeping at least two.
      trimmed = series.drop_while { _1[:everyday_cents].zero? && _1[:bills_cents].zero? }
      series = trimmed.size >= 2 ? trimmed : series.last(2)

      { months: series, categories: EVERYDAY.map { { key: _1, label: LABELS.fetch(_1, _1.capitalize) } },
        headline: headline(rows, today) }
    end

    # The everyday category that moved most: the last 30 days against the 30 before.
    def headline(rows, today)
      recent = (today - 29)..today
      before = (today - 59)..(today - 30)
      changes = EVERYDAY.filter_map do |c|
        now = rows.select { |_, cat, _, d| cat == c && recent.cover?(d) }.sum { _3 }
        was = rows.select { |_, cat, _, d| cat == c && before.cover?(d) }.sum { _3 }
        next if was < 20_00 || now.zero? # too small to say anything about

        pct = ((now - was) * 100.0 / was).round
        [c, now, was, pct] if pct.abs >= 10
      end
      c, now, was, pct = changes.max_by { |_, n, w, _| (n - w).abs }
      return nil unless c

      label = LABELS.fetch(c, c.capitalize)
      { category: c, now_cents: now, before_cents: was, percent: pct,
        text: "#{label} #{label == 'Groceries' ? 'are' : 'is'} #{pct.positive? ? 'up' : 'down'} #{pct.abs}% from the 30 days before" }
    end
  end
end
