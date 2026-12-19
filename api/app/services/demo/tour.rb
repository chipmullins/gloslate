module Demo
  # Where the "Try this" guide on the demo banner sends a visitor: the moments
  # that show Gloslate off. Only ever built for demo users.
  module Tour
    module_function

    def links(user)
      home = user.households.homes.first
      tab = user.households.where(kind: "group").first
      return {} unless home

      me = home.members.find_by(user:)
      roommate = home.members.current.where.not(id: me&.id).first
      pending = home.payments.pending.where(to_member: me).order(:marked_at).first
      request = tab && PaymentRequest.where(household: tab).order(:created_at).last
      {
        home_id: home.id,
        roommate_id: roommate&.id,
        roommate_name: roommate&.first_name,
        pending_payment_id: pending&.id,
        statement_id: home.statements.order(:period_end).last&.id,
        friend_tab_id: tab&.id,
        request_url: request && "/r/#{request.token}"
      }.compact
    end
  end
end
