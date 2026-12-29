# How the money math works

The engine is in [`api/lib/hometab/ledger`](../api/lib/hometab/ledger). It's plain Ruby: whole numbers in, whole numbers out, no Rails and no database. That makes every rule below testable on its own.

```
expense ──> Split ──> who owes a share
                        │
                        v
                  ExpenseDebts ──> who owes whom for this one expense
                        │
payments ───────────────┤
                        v
                    Balances ──> who owes whom overall
                        │
                        v
                    Simplify ──> a short list of payments that settles a group
```

## 1. Whole cents

Amounts are integers in Postgres, Ruby and TypeScript. Typed amounts are parsed as text, never through a float ([`money.rb`](../api/lib/hometab/money.rb), [`money.ts`](../mobile/src/lib/money.ts)).

## 2. Split: one expense into shares

There are four kinds: equal, shares ("I had two"), percentages and exact amounts. Percentages are stored as basis points, so 33.33% is 3,333 and not a decimal.

Everyone's share rounds **down**, and the leftover cents go to the person who paid:

| Expense | Split | Shares |
| --- | --- | --- |
| $84.37, Sam paid | Sam and Alex, equal | Alex $42.18, Sam $42.19 |
| $283.00, Ben paid | Sam, Maya and Ben, equal | Sam $94.33, Maya $94.33, Ben $94.34 |

So nobody pays more than an even split because of rounding, and the shares always add up to the exact total. If the payer isn't part of the split, the leftover cents go one each to the people who are.

Code: [`split.rb`](../api/lib/hometab/ledger/split.rb)

## 3. ExpenseDebts: who owes whom for one expense

With one payer, everyone else owes them their share. With several, each person's position is what they paid minus their share, and whoever is short pays whoever is over, biggest first.

A $90 dinner for three, where Ana put in $50 and Ben $40: everyone's share is $30, so Cy owes Ana $20 and Ben $10.

Code: [`expense_debts.rb`](../api/lib/hometab/ledger/expense_debts.rb)

## 4. Balances: who owes whom overall

Every expense and every counted payment is replayed, and what two people owe each other is netted to one number. Nothing is stored, so there's no balance that can drift away from its history.

Code: [`balances.rb`](../api/lib/hometab/ledger/balances.rb)

## 5. Simplify: settling a group

Each person's debts add up to one position: owed money, or owing it. Then the person who owes the most pays the person who is owed the most, and it repeats until everyone is at zero.

- Every payment settles at least one person completely, so *n* people need at most *n* − 1 payments.
- Ties are broken by ID, so everyone sees the same plan.
- **It isn't always the shortest plan.** Say three people are owed $3, $2 and $2, and two owe $4 and $3. Three payments can settle that ($3 to $3, then $4 split across the two $2s). Largest-to-largest takes four. Finding the true minimum means checking which groups of people cancel out exactly, which gets slow quickly as groups grow, so I chose the simple rule.

Code: [`simplify.rb`](../api/lib/hometab/ledger/simplify.rb)

## 6. The ledger

Expenses, edits, deletions and payments are written to `ledger_events`. An edit saves the old and new values. A Postgres trigger rejects any update or delete on that table, on top of the check in the model.

Monthly statements are frozen by a trigger too. If an older expense changes later, the next statement lists it as an adjustment, with what it was and what it is now.

Code: [ledger trigger](../api/db/migrate/20261104170300_create_ledger_events.rb), [statement trigger](../api/db/migrate/20261105030000_create_statements.rb), [`generate.rb`](../api/app/services/statements/generate.rb)

## 7. Payments

Gloslate never moves money, so a payment is something people say happened:

1. The payer marks it paid. It counts as pending.
2. The person who got it confirms, or it confirms itself after three days if they have an account and could have said no.
3. Either of them can question it for 30 days.

A pending payment already covers that much of the debt, so it can't be paid twice while it waits. Marking a payment locks the household row, and a repeat within two minutes returns the first one.

Code: [`mark.rb`](../api/app/services/payments/mark.rb), [`respond.rb`](../api/app/services/payments/respond.rb)

## 8. One number per person

You might share a home, a trip and a one-on-one tab with the same person. Gloslate adds those up to one number and can settle it in one step, but it records a separate payment in each tab, so every tab's own history still adds up.

Code: [`people/net.rb`](../api/app/services/people/net.rb)

## 9. Receipts

The text is read on the phone. Items are parsed from it, each one goes to everyone or to the people who had it, and tax and tip are spread in proportion.

Code: [`receipt.ts`](../mobile/src/lib/receipt.ts), [`receipt.test.ts`](../mobile/scripts/receipt.test.ts)
