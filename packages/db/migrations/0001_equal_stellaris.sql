CREATE TABLE `redirects` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`source_path` text NOT NULL,
	`target_url` text NOT NULL,
	`status_code` integer DEFAULT 301 NOT NULL,
	`hits` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `redirects_site_source_uidx` ON `redirects` (`site_id`,`source_path`);--> statement-breakpoint
CREATE TABLE `seo_meta` (
	`content_id` text PRIMARY KEY NOT NULL,
	`focus_keyword` text DEFAULT '' NOT NULL,
	`title_template` text DEFAULT '' NOT NULL,
	`meta_description` text DEFAULT '' NOT NULL,
	`canonical_url` text DEFAULT '' NOT NULL,
	`robots` text DEFAULT 'index,follow' NOT NULL,
	`og_title` text DEFAULT '' NOT NULL,
	`og_description` text DEFAULT '' NOT NULL,
	`og_image_id` text,
	`twitter_card` text DEFAULT 'summary_large_image' NOT NULL,
	`schema_type` text DEFAULT 'Article' NOT NULL,
	`schema_json` text DEFAULT '{}' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`content_id`) REFERENCES `contents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`og_image_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
