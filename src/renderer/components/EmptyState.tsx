import { Empty } from 'antd'

interface Props {
  description: string
  image?: 'default' | 'simple'
}

export default function EmptyState({ description, image = 'default' }: Props) {
  return (
    <div className="empty-wrap">
      <Empty image={image === 'simple' ? Empty.PRESENTED_IMAGE_SIMPLE : undefined} description={description} />
    </div>
  )
}
