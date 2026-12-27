import { useParams } from 'react-router-dom'
import { ProfilePage } from '@/pages/fit/ProfilePage'
import { ProfileList } from '@/pages/fit/ProfileList'

export default function FitBook() { const { id } = useParams(); return id ? <ProfilePage id={id} /> : <ProfileList /> }
