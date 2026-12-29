import { IUserData, IUserResult } from "@/server/data"
import type { Role } from "@/app/utils/roles"

export class UserDTO {
	email
	name
	role?: Role
	constructor(data: IUserResult | IUserData) {
		this.email = data?.email
		this.name = data?.name
		this.role = "role" in data ? data.role : undefined
	}
}
