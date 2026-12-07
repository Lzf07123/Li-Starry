export const limits = { to: 20, from: 20, message: 500, star: 12 }
export const sendRetryWindow = 15 * 60_000
export const labels = { to: '收信昵称', from: '寄信落款', message: '祝福正文' }
export const count = value => [...value].length
export const formatLetterNumber = number => Number.isSafeInteger(number) && number > 0 ? `No.${number}` : ''
export const storyPrompts = [
  {
    id: 'detour', title: '那次你说顺路',
    question: '哪一次你说只是顺路，却特地陪了我一程？',
    example: '那晚你说顺路，陪我走到宿舍楼下。后来我才知道，你住在相反的方向。',
  },
  {
    id: 'remember', title: '你记得我的小习惯',
    question: '哪件连我自己都快忘了的小事，你却一直记得？',
    example: '上次你帮我带奶茶，还是三分糖、去冰。我只在第一次见面时随口提过。',
  },
  {
    id: 'thanks', title: '一句迟到的谢谢',
    question: '今年有哪件事，我一直没来得及跟你说谢谢？',
    example: '我第一次上台发言时忘了词，抬头看到你还在冲我点头。那天忘了说，谢谢你。',
  },
]
export const storyPrompt = id => storyPrompts.find(prompt => prompt.id === id)

export function normalize(value, field) {
  if (typeof value !== 'string') return ''
  value = value.replace(/\r\n?/g, '\n').trim()
  return field === 'message' ? value : value.replace(/\s+/g, ' ')
}

export function validateLetter(input, withStar = true) {
  const value = {}
  const errors = {}
  for (const field of Object.keys(labels)) {
    const content = normalize(input?.[field], field)
    value[field] = content
    if (!content) errors[field] = `请填写${labels[field]}`
    else if (count(content) > limits[field]) errors[field] = `${labels[field]}最多 ${limits[field]} 个字符`
    else if (/[\u0000-\u0008\u000b-\u001f\u007f\p{Surrogate}]/u.test(content)) errors[field] = `${labels[field]}含有不可用字符`
  }
  if (withStar) {
    value.star = input?.star
    if (!Number.isInteger(value.star) || value.star < 0 || value.star >= limits.star) {
      errors.star = '请选择一个星位'
    }
    if (input?.prompt !== undefined) {
      if (storyPrompt(input.prompt)) value.prompt = input.prompt
      else errors.prompt = '写信题目已失效，请重新选择'
    }
  }
  return { value, errors }
}
