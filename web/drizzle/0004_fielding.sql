CREATE TABLE "fielding" (
	"player_id" integer NOT NULL,
	"format_key" "format_key" NOT NULL,
	"matches" integer NOT NULL,
	"innings" integer NOT NULL,
	"catches" integer NOT NULL,
	"caught_bowled" integer NOT NULL,
	"stumpings" integer NOT NULL,
	"run_outs" integer NOT NULL,
	"most" smallint NOT NULL,
	"keeper" boolean NOT NULL,
	"rank_percentile" real,
	"rank_median" real,
	"rank_players" integer,
	"content_hash" text NOT NULL,
	CONSTRAINT "fielding_player_id_format_key_pk" PRIMARY KEY("player_id","format_key")
);
--> statement-breakpoint
ALTER TABLE "fielding" ADD CONSTRAINT "fielding_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;