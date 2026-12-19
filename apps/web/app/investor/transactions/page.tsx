'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function Transactions() { const r = useRouter(); useEffect(() => { r.replace('/investor/wallet'); }, [r]); return null; }
