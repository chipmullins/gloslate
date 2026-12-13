module Payments
  # Payments you sent or received in one tab, newest first, each with where the slate stood right
  # after it: the ledger replayed up to that payment (expenses logged before it, earlier confirmed
  # payments, and this one). Nothing is stored; an edit to an older expense changes the replay too.
  #
  # slate_after_cents is from your side: positive = they owe you, negative = you owe them, 0 = clean slate.
  # In a tab where everyone settles the quickest way (3+ people, simplify on) it's your overall
  # position in the tab instead of the pair (slate_scope "tab"); otherwise it's just the two of you.
  # A pending payment shows the slate as it will be once it's confirmed; a questioned one shows none.
  class Log
    LIMIT = 200

    def self.call(...) = new(...).call

    def initialize(household:, me:, member_id: nil, year: nil)
      @household = household
      @me = me
      @member_id = member_id
      @year = year
    end

    def call
      scope = @household.payments.where("from_member_id = :me OR to_member_id = :me", me: @me.id)
      scope = scope.where("from_member_id = :m OR to_member_id = :m", m: @member_id) if @member_id.present?
      scope = scope.where(marked_at: Time.zone.local(@year, 1, 1)...Time.zone.local(@year + 1, 1, 1)) if @year
      rows = scope.order(marked_at: :desc, id: :desc).limit(LIMIT).to_a
      return [] if rows.empty?

      tab_wide = @household.simplified?
      expenses = expense_entries
      confirmed = @household.payments.counted.pluck(:id, :from_member_id, :to_member_id, :amount_cents, :marked_at)

      rows.map do |p|
        other = p.from_member_id == @me.id ? p.to_member_id : p.from_member_id
        slate = p.status == "disputed" ? nil : slate_after(p, other, expenses, confirmed, tab_wide)
        Payments::Serializer.call(p, me: @me).merge(other_member_id: other, slate_after_cents: slate, slate_scope: tab_wide ? "tab" : "pair")
      end
    end

    private

    # [created_at, entry] for every active expense, in the shape the money engine takes.
    def expense_entries
      active = @household.expenses.active
      shares = ExpenseShare.joins(:expense).merge(active).pluck(:expense_id, :member_id, :share_cents).group_by(&:first)
      active.pluck(:id, :payer_id, :paid_by, :created_at).filter_map do |id, payer_id, paid_by, at|
        rows = shares[id] or next
        [at, { type: :expense, payer_id:, shares: rows.to_h { |_, m, c| [m, c] }, payers: paid_by&.transform_values(&:to_i) }.compact]
      end
    end

    def slate_after(payment, other, expenses, confirmed, tab_wide)
      at = payment.marked_at
      entries = expenses.filter_map { |t, e| e if t <= at }
      confirmed.each do |id, from, to, cents, marked|
        next if id == payment.id || marked > at || (marked == at && id > payment.id)

        entries << { type: :payment, from_id: from, to_id: to, amount_cents: cents }
      end
      entries << { type: :payment, from_id: payment.from_member_id, to_id: payment.to_member_id, amount_cents: payment.amount_cents }

      debts = Hometab::Ledger::Balances.call(entries)
      if tab_wide
        Hometab::Ledger::Balances.net_positions(debts)[@me.id] || 0
      else
        debts.sum do |d|
          if d.creditor == @me.id && d.debtor == other then d.cents
          elsif d.debtor == @me.id && d.creditor == other then -d.cents
          else 0
          end
        end
      end
    end
  end
end
