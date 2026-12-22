import { Entity, PrimaryColumn } from "typeorm";

@Entity({ name: "users", schema: "public" })
export class UserIdentityEntity {
  @PrimaryColumn("uuid")
  id!: string;
}
