//@ts-ignore
export async function getFeedCandidates(prisma){
    return prisma.trendingPost.findMany({
        orderBy:{rank:"asc"},
        take:30,
        include:{
            post:{
                include:{
                    tags:{
                        include:{
                            tag:true
                        }
                    }
                }
            }
        }
    });
}

//@ts-ignore
export async function scorePostForUser(post,userTagAffinity){
    let tagBoost=0;
    for(const pt of post.tags){
        const tagName= pt.tag.name;
        tagBoost+=userTagAffinity.get(tagName) ?? 0;
    }

    return post.score+tagBoost*2;
}