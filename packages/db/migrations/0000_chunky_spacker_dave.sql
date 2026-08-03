CREATE TABLE "case_radiator_mounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" text NOT NULL,
	"confidence" text NOT NULL,
	"sizes" text[] NOT NULL,
	"max_thickness_mm" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cases" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"motherboard_support" text[] NOT NULL,
	"max_motherboard_width_mm" integer NOT NULL,
	"max_gpu_length_mm" integer NOT NULL,
	"max_gpu_length_with_front_fan_mm" integer NOT NULL,
	"max_gpu_thickness_slots" integer NOT NULL,
	"max_cooler_height_mm" integer NOT NULL,
	"max_psu_length_mm" integer NOT NULL,
	"side_panel_clearance_mm" integer,
	"psu_form_factor_support" text[] NOT NULL,
	"cages_block_front_radiator" boolean NOT NULL,
	"bays_25" integer NOT NULL,
	"bays_35" integer NOT NULL,
	"front_io" jsonb NOT NULL,
	"lighting_connector" text,
	"expansion_slots" integer NOT NULL,
	"included_fans" integer NOT NULL,
	"volume_litres" integer NOT NULL,
	"front_panel_material" text NOT NULL,
	"side_panel_material" text NOT NULL,
	"vertical_gpu_support" boolean NOT NULL,
	"colour" text NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "coolers" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"socket_support" text[] NOT NULL,
	"height_mm" integer NOT NULL,
	"tdp_rating_w" integer NOT NULL,
	"radiator_size_mm" integer NOT NULL,
	"radiator_thickness_mm" integer NOT NULL,
	"fan_thickness_mm" integer NOT NULL,
	"ram_clearance_mm" integer NOT NULL,
	"ram_clearance_height_limit_mm" integer,
	"offset_design" boolean NOT NULL,
	"noise_dba" double precision NOT NULL,
	"fan_count" integer NOT NULL,
	"fan_size_mm" integer NOT NULL,
	"backplate_required" boolean NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "cpus" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"socket" text NOT NULL,
	"microarchitecture" text NOT NULL,
	"codename" text NOT NULL,
	"p_cores" integer NOT NULL,
	"e_cores" integer NOT NULL,
	"threads" integer NOT NULL,
	"base_clock_mhz" integer NOT NULL,
	"boost_clock_mhz" integer NOT NULL,
	"tdp_w" integer NOT NULL,
	"ppt_w" integer NOT NULL,
	"l2_cache_kb" integer NOT NULL,
	"l3_cache_kb" integer NOT NULL,
	"memory_types" text[] NOT NULL,
	"supported_module_classes" text[] NOT NULL,
	"max_memory_speed_mts" integer NOT NULL,
	"memory_channels" integer NOT NULL,
	"max_memory_gb" integer NOT NULL,
	"ecc_support" boolean NOT NULL,
	"integrated_graphics" text,
	"pcie_version" text NOT NULL,
	"pcie_lanes" integer NOT NULL,
	"included_cooler" boolean NOT NULL,
	"unlocked" boolean NOT NULL,
	"lithography_nm" integer NOT NULL,
	"release_notes" jsonb,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "gpu_power_connectors" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"confidence" text NOT NULL,
	"type" text NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gpus" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"chipset" text NOT NULL,
	"vram_gb" integer NOT NULL,
	"vram_type" text NOT NULL,
	"vram_bus_bits" integer NOT NULL,
	"boost_clock_mhz" integer NOT NULL,
	"tbp_w" integer NOT NULL,
	"transient_multiplier" double precision NOT NULL,
	"recommended_psu_w" integer NOT NULL,
	"length_mm" integer NOT NULL,
	"height_mm" integer NOT NULL,
	"thickness_mm" integer NOT NULL,
	"slot_width" integer NOT NULL,
	"outputs" text[] NOT NULL,
	"pcie_interface" text NOT NULL,
	"fan_count" integer NOT NULL,
	"connector_types" text[] NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "memory_kits" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"module_class" text NOT NULL,
	"speed_mts" integer NOT NULL,
	"module_count" integer NOT NULL,
	"module_capacity_gb" integer NOT NULL,
	"cas_latency" integer NOT NULL,
	"timings" text NOT NULL,
	"voltage_v" double precision NOT NULL,
	"ecc" boolean NOT NULL,
	"height_mm" integer NOT NULL,
	"heat_spreader" boolean NOT NULL,
	"rgb" boolean NOT NULL,
	"profile_type" text NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "motherboard_cpu_support" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"confidence" text NOT NULL,
	"cpu_mpn" text NOT NULL,
	"min_bios_version" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "motherboard_m2_slots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"confidence" text NOT NULL,
	"slot_key" text NOT NULL,
	"lengths" text[] NOT NULL,
	"protocols" text[] NOT NULL,
	"pcie_gen" integer NOT NULL,
	"lane_source" text NOT NULL,
	"shared_with" text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "motherboard_pcie_slots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"confidence" text NOT NULL,
	"physical" text NOT NULL,
	"electrical" integer NOT NULL,
	"gen" integer NOT NULL,
	"bifurcation" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "motherboards" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"socket" text NOT NULL,
	"chipset" text NOT NULL,
	"form_factor" text NOT NULL,
	"dimensions_mm" jsonb NOT NULL,
	"memory_type" text NOT NULL,
	"memory_slots" integer NOT NULL,
	"max_memory_gb" integer NOT NULL,
	"supported_speeds_mts" text[] NOT NULL,
	"sata_ports" integer NOT NULL,
	"shipped_bios_version" text,
	"bios_flashback" boolean NOT NULL,
	"internal_headers" jsonb NOT NULL,
	"display_outputs" text[] NOT NULL,
	"eps_connectors_required" integer NOT NULL,
	"vrm_phases" integer NOT NULL,
	"wifi_standard" text,
	"ethernet_gbps" double precision NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "power_supplies" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"wattage" integer NOT NULL,
	"efficiency_rating" text NOT NULL,
	"atx_version" text NOT NULL,
	"form_factor" text NOT NULL,
	"length_mm" integer NOT NULL,
	"modularity" text NOT NULL,
	"connector_types" text[] NOT NULL,
	"fanless_mode" boolean NOT NULL,
	"warranty_years" integer NOT NULL,
	"oem_platform" text NOT NULL,
	"protections" text[] NOT NULL,
	"extra" jsonb
);
--> statement-breakpoint
CREATE TABLE "psu_connectors" (
	"id" uuid PRIMARY KEY NOT NULL,
	"part_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"confidence" text NOT NULL,
	"type" text NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_drives" (
	"part_id" uuid PRIMARY KEY NOT NULL,
	"interface" text NOT NULL,
	"form_factor" text NOT NULL,
	"capacity_gb" integer NOT NULL,
	"nand_type" text NOT NULL,
	"dram_cache" boolean NOT NULL,
	"seq_read_mbs" integer NOT NULL,
	"seq_write_mbs" integer NOT NULL,
	"tbw" integer NOT NULL,
	"double_sided" boolean NOT NULL,
	"heatsink_included" boolean NOT NULL,
	"heatsink_height_mm" integer NOT NULL,
	"extra" jsonb
);
