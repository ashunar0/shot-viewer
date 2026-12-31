CREATE TABLE `images` (
	`hash` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `run_images` (
	`run_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`before_hash` text,
	`after_hash` text,
	`position` integer NOT NULL,
	PRIMARY KEY(`run_id`, `name`),
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`repository_id` text NOT NULL,
	`repository` text NOT NULL,
	`branch` text NOT NULL,
	`commit` text NOT NULL,
	`pull_request` integer,
	`is_main` integer NOT NULL,
	`image_count` integer NOT NULL,
	`diff_count` integer NOT NULL,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `runs_created_at` ON `runs` (`created_at`);