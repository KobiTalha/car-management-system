import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCarsTable1793991429524 implements MigrationInterface {
    name = 'CreateCarsTable1793991429524'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."cars_fueltype_enum" AS ENUM('petrol', 'diesel', 'electric', 'hybrid', 'cng')`);
        await queryRunner.query(`CREATE TYPE "public"."cars_transmission_enum" AS ENUM('manual', 'automatic')`);
        await queryRunner.query(`CREATE TYPE "public"."cars_status_enum" AS ENUM('available', 'sold', 'reserved', 'in_maintenance')`);
        await queryRunner.query(`CREATE TABLE "cars" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "make" character varying NOT NULL, "model" character varying NOT NULL, "year" integer NOT NULL, "color" character varying NOT NULL, "vin" character varying(17) NOT NULL, "price" numeric(12,2) NOT NULL, "mileage" integer NOT NULL, "fuelType" "public"."cars_fueltype_enum" NOT NULL, "transmission" "public"."cars_transmission_enum" NOT NULL, "status" "public"."cars_status_enum" NOT NULL DEFAULT 'available', "description" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_1a56deecb54b4ed4917445f49e9" UNIQUE ("vin"), CONSTRAINT "PK_fc218aa84e79b477d55322271b6" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "cars"`);
        await queryRunner.query(`DROP TYPE "public"."cars_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."cars_transmission_enum"`);
        await queryRunner.query(`DROP TYPE "public"."cars_fueltype_enum"`);
    }

}
