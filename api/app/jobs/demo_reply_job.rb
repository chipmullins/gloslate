# A made-up person in a demo answering the visitor (see Demo::Reply).
class DemoReplyJob < ApplicationJob
  queue_as :default

  def perform(reply, *ids)
    case reply
    when "confirm" then Demo::Reply.confirm(*ids)
    when "pay" then Demo::Reply.pay(*ids)
    end
  end
end
