import React from 'react'
import { requirePanelPage } from '@/server/guard'

export default async function CreatePropertyLayout(props: {
	children: React.ReactNode
	params: Promise<{ lang: string }>
}) {
	const { lang } = await props.params
	await requirePanelPage(lang, "AGENT")
	return <>{props.children}</>
}
