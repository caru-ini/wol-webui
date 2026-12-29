CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`mac` text NOT NULL,
	`address` text NOT NULL,
	`port` integer NOT NULL,
	`online` integer DEFAULT false NOT NULL,
	`ip` text,
	`last_seen_at` integer,
	`wake_requested_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `devices_mac_unique` ON `devices` (`mac`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`picture` text,
	`expires_at` integer NOT NULL
);
