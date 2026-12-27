CREATE TABLE "duels" (
	"player_id" integer NOT NULL,
	"format_key" "format_key" NOT NULL,
	"faced" json NOT NULL,
	"bowled_to" json NOT NULL,
	"content_hash" text NOT NULL,
	CONSTRAINT "duels_player_id_format_key_pk" PRIMARY KEY("player_id","format_key")
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "scorecard_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "photo_ratio" real;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "bio" jsonb;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "bio" jsonb;--> statement-breakpoint
ALTER TABLE "duels" ADD CONSTRAINT "duels_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;