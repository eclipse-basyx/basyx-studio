CREATE TABLE "infrastructure_checks" (
	"infrastructure_id" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"endpoints" jsonb NOT NULL,
	CONSTRAINT "infrastructure_checks_infrastructure_id_checked_at_pk" PRIMARY KEY("infrastructure_id","checked_at")
);
--> statement-breakpoint
ALTER TABLE "infrastructure_checks" ADD CONSTRAINT "infrastructure_checks_infrastructure_id_infrastructures_id_fk" FOREIGN KEY ("infrastructure_id") REFERENCES "public"."infrastructures"("id") ON DELETE cascade ON UPDATE no action;