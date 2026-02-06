Definitions and concepts:

Alert typologies - the types of suspicious patterns that triggered this case (keywords, flow-through, manual review, etc). Pulled from BirdDesk.

Alerted transactions - the specific transactions that triggered the alert. Also from BirdDesk.

Person info - basic details about the user being investigated (name, username, dob, address, phone). Extracted from the admin panel.

Payment methods - all payment methods on file for this user (cards, bank accounts, fedwire). Checks if any are blacklisted. Also flags third-party payment methods where the name doesn't match the account holder.

User transactions - all transactions for this user with risk scores (high/medium/low) from the chain tracer batch risk tool.

Blocked transactions - transactions that were actually stopped by the system, with reasons why they were blocked.

Prior cases - finds all previous cases associated with this user from three sources: associated entities, admin comments, and birddesk search.

Associated reviews - for each prior case, gets the review details including the review period dates, a summary of the write-up, and what typologies were flagged in that review.

Events - user activity events (sign ins, password resets, 2fa attempts, etc) filtered to a relevant time window. Each event is enriched with geolocation data to show what country the IP was from.

The time window for events is calculated as: earliest review start date minus 60 days, to latest review end date plus 15 days. This captures activity before and after the suspicious periods.

All this data feeds into a React interface (report_interface.tsx) that displays everything in tabs: overview, transactions, events, reviews, and details.

The file structure:
- main.sand - orchestrates everything
- get_alert_typologies_from_birddesk.sand - gets alert types
- get_alerted_transactions.sand - gets flagged transactions
- get_alerted_user_id.sand - extracts user id from transactions
- get_person_details.sand - gets user info
- get_payment_methods.sand - gets payment methods
- get_transactions_for_user.sand - gets all transactions with risk scores
- get_blocked_transactions_summary.sand - gets blocked transactions
- get_prior_cases.sand - finds prior cases from multiple sources
- get_associated_unique_reviews.sand - gets review details for prior cases
- get_events.sand - gets user events with geolocation
- build_report_interface.sand - renders the react interface
- report_interface.tsx - the actual react component

To run it, set the coin_id in main.sand and execute main() 
