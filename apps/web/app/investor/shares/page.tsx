import { redirect } from 'next/navigation';

/** The platform does not handle shares. This old address now goes to a working page. Nothing was deleted from the database. */
export default function Moved() { redirect('/investor'); }
