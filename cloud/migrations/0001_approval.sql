CREATE TABLE `decisions` (
	`repository_id` text NOT NULL,
	`scope` text NOT NULL,
	`name` text NOT NULL,
	`before_hash` text NOT NULL,
	`after_hash` text NOT NULL,
	`decision` text NOT NULL,
	`decided_by` text NOT NULL,
	`decided_at` integer NOT NULL,
	`from_pull_request` integer,
	PRIMARY KEY(`repository_id`, `scope`, `name`, `before_hash`, `after_hash`)
);
--> statement-breakpoint
ALTER TABLE `runs` ADD `github_status` text;--> statement-breakpoint
CREATE INDEX `run_images_diffs` ON `run_images` (`run_id`) WHERE "run_images"."kind" <> 'passed';