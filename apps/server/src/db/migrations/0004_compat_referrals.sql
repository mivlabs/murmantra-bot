CREATE INDEX "compat_invites_owner_idx" ON "compat_invites" USING btree ("owner_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "compat_invites_invitee_idx" ON "compat_invites" USING btree ("invitee_id");--> statement-breakpoint
CREATE INDEX "compat_pairs_user_a_idx" ON "compat_pairs" USING btree ("user_a");--> statement-breakpoint
CREATE INDEX "compat_pairs_user_b_idx" ON "compat_pairs" USING btree ("user_b");--> statement-breakpoint
CREATE UNIQUE INDEX "readings_compat_teaser_unique" ON "readings" USING btree ("pair_id") WHERE "readings"."kind" = 'compat_teaser';--> statement-breakpoint
CREATE UNIQUE INDEX "readings_compat_full_unique" ON "readings" USING btree ("pair_id") WHERE "readings"."kind" = 'compat_full';--> statement-breakpoint
CREATE INDEX "referrals_inviter_rewarded_idx" ON "referrals" USING btree ("inviter_id","rewarded_at");