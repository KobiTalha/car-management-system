import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCarPhotosTable1793992471285 implements MigrationInterface {
    name = 'CreateCarPhotosTable1793992471285'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "car_photos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "url" character varying NOT NULL, "filename" character varying NOT NULL, "originalName" character varying NOT NULL, "mimetype" character varying NOT NULL, "size" integer NOT NULL, "isPrimary" boolean NOT NULL DEFAULT false, "carId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_d7f7ecfcda4b3ac8ac2cfce1f74" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "car_photos" ADD CONSTRAINT "FK_cadad92c18fba858212e33674eb" FOREIGN KEY ("carId") REFERENCES "cars"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "car_photos" DROP CONSTRAINT "FK_cadad92c18fba858212e33674eb"`);
        await queryRunner.query(`DROP TABLE "car_photos"`);
    }

}
