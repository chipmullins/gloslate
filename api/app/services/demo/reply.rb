module Demo
  # Nobody is behind the made-up people in a demo, so without this an "I paid"
  # would wait on them forever. A few seconds after the visitor marks a payment
  # or sends a request, the other person answers through the same services a real
  # one would use: they confirm it, or mark what they owe as paid.
  module Reply
    CONFIRM_AFTER = 4.seconds
    PAY_AFTER = 6.seconds

    module_function

    # The visitor said "I paid": the person they paid will confirm it.
    def to_payment(payment)
      return unless payment.household.demo? && payment.status == "pending"

      DemoReplyJob.set(wait: CONFIRM_AFTER).perform_later("confirm", payment.id)
    end

    # The visitor asked for money: the person they asked will mark it paid.
    def to_request(household:, from:, to:)
      return unless household.demo?

      DemoReplyJob.set(wait: PAY_AFTER).perform_later("pay", household.id, from.id, to.id)
    end

    def confirm(payment_id)
      payment = Payment.find_by(id: payment_id)
      return unless payment&.household&.demo? && payment.status == "pending"

      Payments::Respond.confirm!(payment:, actor: payment.to_member)
    end

    def pay(household_id, from_id, to_id)
      household = Household.find_by(id: household_id)
      return unless household&.demo?

      from, to = household.members.find(from_id), household.members.find(to_id)
      cents = household.owed_cents(from, to) - household.payments.pending.where(from_member: from, to_member: to).sum(:amount_cents)
      return unless cents.positive?

      Payments::Mark.call(household:, actor: from, from:, to:, amount_cents: cents, method: "venmo")
    end
  end
end
