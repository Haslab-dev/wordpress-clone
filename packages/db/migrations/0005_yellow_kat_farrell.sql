CREATE TABLE `backups` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`r2_key` text NOT NULL,
	`trigger_type` text DEFAULT 'manual' NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`tables_count` integer DEFAULT 0 NOT NULL,
	`media_count` integer DEFAULT 0 NOT NULL,
	`error_message` text,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `backups_site_created_idx` ON `backups` (`site_id`,`created_at`);